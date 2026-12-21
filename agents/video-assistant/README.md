# The video assistant: the LiveKit worker

The worker of INV-91 (« Claire, assistante IA » in video, #374). It runs on LiveKit Cloud, one
job per video session, outside the pnpm workspace with its own lockfile
(`docs/adr/2026-12-01-video-assistant.md`).

What it does: it joins the room `core` opened, says the assistant's opening line (she is an AI, brand
guide 7.1), then hears the user (Voxtral, Mistral's EU host), hands the words to the **brain**,
and speaks the answer (text to speech), while Runway renders the assistant's video from that audio
(`@livekit/agents-plugin-runway`, an avatar of the owner's Runway project). Captions are LiveKit's
transcriptions, sent to the room. The session lasts `VIDEO_SESSION_SECONDS` (300, five minutes
at most, from Runway's start): a warning that offers to stop 45 s before the end, then a closing
line with thanks; the time left goes to the user on the data topic `assistant.session`.
LiveKit's recording is off in code (`src/session.ts`); in a test room only,
`VIDEO_DEBUG_RECORD=traces` keeps redacted traces and logs, never audio. Runway's side is not
set by code (the ADR says what is checked).

**The brain** answers, never the worker: `core`'s assistant, the chat's, with its tools under
the user's rights and the same history (the owner's choice of 1 December 2026; #395).
`src/brain/core.ts` asks `core` for each turn on the conversation the room was opened for: the
job's metadata, set by `core` at dispatch, carries the conversation and a turn token (`vt1.…`),
sent with the worker's secret (`x-video-worker-secret`); the answer's stream is spoken as it
comes. Once `core` holds a turn, the worker says so on the data topic `assistant.turn`
(`{ "type": "kept", "views": [...] }`): the page reads the conversation again, so the written
side already holds the spoken turns. `core`'s daily cap and its failures are said with fixed
lines. `src/brain/stub.ts` answers from seed fixtures with fixed lines, for trying the voice and
the video only, and only in a room named `video-test-…` (it speaks for client 1 of the seed).

## Commands (from this folder)

| Command | Purpose |
| --- | --- |
| `pnpm install --frozen-lockfile` | Install (its own lockfile) |
| `pnpm check` | The folder's checks: generated copies current, types, tests |
| `pnpm texts` / `pnpm fixtures` | Regenerate the copies of `packages/i18n` and of the seed |
| `pnpm dev` | Build and run against `LIVEKIT_URL` (try it in LiveKit's agents playground) |
| `lk agent create` / `lk agent deploy` | Create and deploy the agent on LiveKit Cloud (`Dockerfile`) |
| `node scripts/open-test-room.mjs --out <file> [--stt <name>] [--tts <name>]` | Writes a test room's link to a file (never printed) |

A test link starts nothing until opened. It stays valid 15 minutes, and each opening starts a
Runway session (billed), so open it once. An `--stt` or `--tts` name not in `src/engines.ts` is
ignored without a word: the session then uses the settings' engines.

## Settings

Secrets (never in the repository, never printed): `LIVEKIT_URL`, `LIVEKIT_API_KEY`,
`LIVEKIT_API_SECRET`, `MISTRAL_API_KEY`, `RUNWAYML_API_SECRET`; optional, `DEEPGRAM_API_KEY` and
`CARTESIA_API_KEY`, which call Deepgram (EU host) and Cartesia directly instead of through
LiveKit Inference, whose free plan holds 2.50 USD of speech a month. Settings with defaults, in
`src/config.ts`: `VIDEO_SESSION_SECONDS` (90 to 300), `VIDEO_STT_MODEL`
(Deepgram Nova 3) and `VIDEO_TTS_MODEL` (Cartesia Sonic 3.6), closed lists, `VIDEO_TTS_VOICE`
(by default « Solène », the owner's choice of 2 December 2026, or « Marie » for Voxtral),
`MISTRAL_SERVER_URL` (closed list), `VIDEO_DEBUG_RECORD` (`off`, or `traces`: in a test room
only, redacted traces and logs at LiveKit, never audio). Required, with no default: `VIDEO_AVATAR_ID` (the Runway
character's UUID), `VIDEO_BRAIN`
(`core`; `stub` serves test rooms only) and, for `core`, `CORE_URL` (`https://`) and
`VIDEO_WORKER_SECRET` (32 characters at least, the same as `core`'s).

## Generated files

`src/texts.generated.ts` (from `packages/i18n/src/video-assistant.ts`) and
`src/tools/fixtures.generated.json` (from `apps/core/src/domain/seed/`) are written by the
scripts of `scripts/`, never by hand, and committed so that the image builds from this folder
alone. `pnpm check` fails when either is stale.

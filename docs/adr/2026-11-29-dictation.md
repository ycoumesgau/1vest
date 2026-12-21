# The dictation's transcription

Status: accepted (the owner, 2026-11-29): the provider and the key (Voxtral, by Mistral,
investor PRD 9.6; the key of an organisation of his where zero data retention is active, with
no training on the data), then the route's contract, the EU and EFTA endpoint and its cost, as
built (issue #140).

## Context

Every long text field of the three portals offers dictation (D0 v81 to v92, `TextArea`). The
kit takes an engine of the shape `(on: { heard, words, end, failed }) => stop` through
`DictationProvider`, and chooses none. The browser's own speech service sends the voice to its
vendor, outside the EU with Chrome, so the owner chose Voxtral. The inference decision
(`2026-11-25-inference.md`) is still open for the assistant; it fixes that no browser calls a
provider and that every call goes through the AI SDK on `core`'s server.

The investor PRD (9.6, section 7) sets the conditions: the audio goes from the browser to its
portal's server, then to `core` with the user's session; `core` holds the key, checks the
audio's type and size, keeps no audio and logs no words; the microphone is offered only once
zero data retention is active on the account, with a model it covers, on the endpoint used; if
Mistral offers an EU endpoint, the dictation uses it.

## Decision

- **Offline transcription, phrase by phrase.** The browser cuts what it hears into phrases at
  each silence (700 ms), 25 s at most, and sends each as it ends. Mistral's realtime mode needs
  a WebSocket from the browser or a long-lived server, which the path through the portal and
  Vercel's functions does not give.
- **The model: `voxtral-mini-2602`** (Voxtral Mini Transcribe 2), pinned. Mistral's retention
  page (read 2026-11-29) covers `/v1/audio/transcriptions` and excludes the models in Labs and
  Public Preview; Voxtral Mini Transcribe 3 (`voxtral-mini-transcribe-3-0`, released
  2026-10-20) is in Public Preview, so it is not used. Version 2 is deprecated since
  2026-10-31 and retired on 2027-04-30: a change of model is a reviewed change of
  `apps/core/src/dictation/voxtral.ts`, made when Version 3 is generally released.
- **The endpoint: `https://api.eu.mistral.ai/v1`**, Mistral's EU regional inference: data
  centres in the EU and EFTA countries, billed 1.1 times the list price (its "Regional
  inference" page, read 2026-11-29). The PRD sends the dictation there since Mistral offers
  it; where exactly the audio is processed stays the owner's to read [V]. The language is not pinned:
  the model detects French and English.
- **Through the AI SDK** (`ai` 7.0.184, `@ai-sdk/mistral` 4.0.91, its transcription model),
  telemetry off, one retry, 20 s per phrase.
- **The route, `/v1/{audience}/dictation`**, for a session of the path's audience (401
  otherwise, before any database):
  - `GET` answers `{ offered, longestSeconds }`. `offered` is the parameter
    `dictation.offered` and `core` holding `MISTRAL_API_KEY`.
  - `POST`, a body `audio/wav` (PCM 16 bits, one channel, 16 kHz, 30 s at most, the data
    chunk ending the file), answers `{ text }`.
  - Errors: 400 `{ error: 'invalid', fields: { audio: 'wav' | 'format' | 'empty' |
    'too_long' } }`; 503 `dictation_unavailable` when not offered; 502
    `transcription_failed` when the provider fails.
  - The body is read up to its bound only, with or without a length (the portal's route too).
  - Nothing is stored. One log line per phrase that reaches the header check: bytes, seconds,
    milliseconds, outcome and the provider's status, never the words, the audio or who spoke.
- **Two house parameters (BO-94)**, the administrator's: `dictation.offered` (a boolean; off
  without its row, seeded on: the account's condition is met by the owner's key, and the model
  and endpoint are covered as read from Mistral's page, [V] below) and
  `dictation.longest_seconds` (10 to 600, seeded 120: under ten seconds no phrase ends, over ten
  minutes it is a recording). The daily quota of section 7 comes in a second step, the owner's
  choice of 2026-11-29 (#154): it needs a table and a line D0 has not drawn. The lines D0 has
  not drawn (« Votre voix n'est pas enregistrée. », the longest dictation reached): #172. The
  model's retirement: #173.
- **The browser engine, in `packages/portal/src/dictation`** (its one consumer, the portals'
  shell, so no package of its own):
  - `voxtralEngine` opens the microphone (Web Audio, an AudioWorklet), cuts the phrases,
    sends each to the portal's own route and writes the words in their order;
  - while the person speaks it calls `heard`, once a second at most, an event added to the
    kit's engine: the field's ten seconds of silence (D0 v81) count silence, not ten seconds
    without words, so a phrase longer than that is not cut;
  - stopped, it sends the phrase under way and gives its words before `end`; at the longest
    dictation it stops the same way by itself;
  - the microphone refused gives `refused`, none or unplugged `missing`, a failed phrase
    `cut`.
  - `VoxtralDictation` gives it to `DictationProvider` once in the browser, and only when
    offered: `SpaceLayout` reads `GET` and wraps every signed-in page of the three portals.
  - Each portal posts a phrase to its own `POST /auth/dictee` (`authRoutes(audience)`):
    `relayPhrase` takes it from a page of its own origin, as WAV, up to 1 MB, and calls
    `core` with the session's cookie; only `{ text }` or an error code comes back.

## Reasons

- The EU endpoint and a covered model are what make « Votre voix n'est pas enregistrée. »
  true, as the PRD conditions it; a newer model in preview would not be covered.
- Phrases rather than a stream: each request is short (under 1 MB), fits a function's limits,
  and a lost phrase loses its words only.
- WAV at 16 kHz is what the route can check by its header without a decoder.

## How it is held

- `apps/core/src/api/routes.test.ts`: both methods refuse a caller without a session.
- `apps/core/src/dictation/route.test.ts`: the EU endpoint, the model, the key, the words
  answered; nothing written but sizes and durations; 400, 502 and 503 before or after the
  provider, the provider's time bounded, a body without its length read to the bound only.
  `wav.test.ts`: the formats refused. `voxtral.test.ts`: telemetry off, one retry.
- `apps/core/src/api/dictation.db.test.ts`: the settings per audience, another audience
  refused, a phrase through the route, the parameters changed by the administrator only.
- `packages/portal/src/dictation/*.test.ts`: the phrases, the WAV, the order of the words, the
  voice heard, the stop, the longest dictation, the three errors, the relay.
  `packages/portal/src/dictation.test.tsx`: the shell offers it as `core` does, the route of
  the three portals relays with the session, and refuses without one.
- `.secretlintrc.json`: a Mistral key written after its variable's name fails the fast level.
- Not held by a test: that the model is served on the EU endpoint for this key, which only a
  call with the key shows (the route logs the provider's status). Mistral's retention page
  names the path `/v1/audio/transcriptions` and no host: that it covers the regional host,
  and a deprecated model, is read from it, not stated [V].

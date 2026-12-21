# The video session's speech engines on the owner's own keys

Status: accepted (2026-12-19). The owner's answer on a card in the project thread « Réparer
l'assistante vidéo Claire »: « Clés Deepgram et Cartesia directes », over moving to Mistral,
a paid LiveKit plan, or waiting for the next month. Amends `2026-12-01-video-assistant.md`
(Engines, Keys, What leaves the EU).

## Context

On 19 December 2026 no video session could hear. The worker joined its room and `core` was
woken, then LiveKit Inference answered 429 to the transcription (`inference.STT`) and the
session closed. LiveKit's free plan (Build) holds 2.50 USD of Inference credits a month, about
fifty minutes of speech (livekit.com/pricing, read 19 December 2026); once spent, the gateway
refuses until the next cycle. Runway's credits (78,132 left) and `core` (woken by the worker
that morning) were not in cause (the worker's log and `core`'s, 19 December 2026).

## Decision

- **Same models, the owner's keys.** With `DEEPGRAM_API_KEY` set in LiveKit Cloud's agent
  secrets, Deepgram Nova 3 is called directly; with `CARTESIA_API_KEY`, Cartesia Sonic 3.6 and
  the voice « Solène ». Each key is optional: without it, its engine stays on LiveKit's
  gateway, as before. A key goes only to its own provider's model (`directKey`, and a model
  prefix check in `agent.ts`). A key set but refused (revoked, credits spent) leaves the
  session unable to hear or speak: no fall back to the gateway, whose credits are what ran out;
  the session ends, as on any engine's unrecoverable error. `describe` logs which keys
  are set, never a key; secretlint knows both variables (rule 2).
- **Hosts pinned in code** (`agent.ts`). Deepgram: its EU host, `wss://api.eu.deepgram.com`,
  which keeps storage and inference in the EU with no fallback outside it (Deepgram's regional
  endpoints, read 19 December 2026) [V]; model improvement opted out (`mip_opt_out`).
  Cartesia: `https://api.cartesia.ai`, which routes to the nearest region; its EU host is an
  enterprise option (Cartesia's regional endpoints, read 19 December 2026) [V]. The text
  spoken is the assistant's answer about fictitious clients.
- **Unchanged.** The end-of-turn model stays at LiveKit, with its local fallback; Runway, the
  brain in `core`, the closed lists of engines and a test room's engines.

## Consequences

- The video session no longer depends on LiveKit's monthly Inference credits once both keys
  are set; it still uses the plan's agent minutes (1,000 a month).
- Two more accounts, the owner's, with their own free credits and terms; their retention is
  each provider's, not LiveKit Inference's zero retention [V].
- The keys work only once set in LiveKit's agent secrets and the worker redeployed
  (`lk agent deploy`). secretlint's pattern was seen red on a probe file by hand; no committed
  fixture tests secretlint's patterns.
- Check: `src/agent.test.ts` (hosts, model names, opt-out), `src/run.test.ts` (each key to
  its provider only), `src/config.test.ts` (no key described).

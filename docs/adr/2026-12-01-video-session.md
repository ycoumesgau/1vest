# The video session, opened by core

Status: accepted (2026-12-01, the core track, on issue #395 of the video workstream, #374).
The worker's credential follows the auth ADR's rule for machines, a key of its own, and is a
technical form decided by the core track under the owner's standing rule of 30 November; the
cap's number is a proposal the coordinator presents to the owner with the assistant's.

## Context

INV-91's video session runs in a LiveKit room: the investor, the worker
(`agents/video-assistant`, `2026-12-01-video-assistant.md`) and Runway's avatar. The brain is
`core`'s assistant (the owner, 1 December 2026): each turn the worker hears comes back to
`core`, which answers under the user's rights. `core` therefore opens the room, decides who may
join it, and gives the worker a credential for the turns of that session only. The turn route
and the history are lot 4's (#144); this decision covers the opening, the turn token, the
worker's way into the turn route, and the cap.

## Decision

- **`POST /v1/investor/assistant/video-sessions`** `{ conversationId?, locale: 'fr' | 'en' }`,
  with the investor's session (the portal's server): answers 201 `{ url, token, room,
  conversationId, endsAt }`; 404 for another audience, or a conversation that is not the
  caller's, or has expired; 400 for a wrong locale or id; 429 `daily_cap` (`video_sessions`);
  503 `video_unavailable` while LiveKit's keys are missing or it does not answer.
- **The conversation**: the caller's own, or a new one started by
  `assistant/conversations.ts` (`startConversation`, channel `video`), shared with lot 4. One
  history: the video mark is carried by each message (the owner, #395).
- **The room** `video-<uuid>` is created by `core` (`livekit-server-sdk` 2.20.1, the worker's
  pin) with the worker dispatched by name (`video-assistant`), three participants at most (the
  visitor, the worker, Runway's avatar), closed a minute after nobody came and twenty seconds
  after the last left, so that a room left open costs nothing for long (whether LiveKit counts
  the dispatched worker as somebody is [V], #408). Its dispatch metadata,
  `{ conversationId, turnToken }`, reaches the worker's job only.
- **The visitor's token**: that room only; joins within a minute (the portal joins at once,
  and a later join would leave its last turns past the turn token's end: the request's 15
  minutes is shortened for that); publishes the microphone only; subscribes; no data and no
  metadata of its own, since the worker reads nothing from the visitor but the voice; an opaque identity
  (`visitor-<16 hex>`, never the user's id, e-mail or name); its `locale` as an attribute, which
  the worker reads.
- **The length**: five minutes, the owner's choice on #374 and the worker's ceiling
  (`VIDEO_SESSION_SECONDS`, 300), not the PRD's ten. `endsAt` is the latest end: a minute to
  join, then the five.
- **The turn token** (`vt1.<claims>.<mac>`): the user, the conversation, the room and an end a
  minute past the latest end (seven minutes after the opening), for a turn said at the last
  second, in base64url JSON, with a keyed digest (`AUTH_SECRET`,
  purpose `video_turn`, as every derived key of the auth ADR). `readTurnToken` gives the claims
  back only for a room name of `core`'s form and before the end; the worker's turn also asks
  the opened session's row for that room, conversation and user, so the token of a refused
  opening serves nothing. No staff or service right is ever
  reached with it.
- **The worker's turn**: `POST /v1/investor/assistant/conversations/{id}/turns`, lot 4's route,
  with `Authorization: Bearer vt1.…` and the worker's own secret in `x-video-worker-secret`
  (`VIDEO_WORKER_SECRET`, 32 characters at least as `AUTH_SECRET`, compared in constant time), since the token
  alone travels through LiveKit. It answers as for the portal, under the token's user's rights
  as an investor, in the token's conversation only, always on the `video` channel, so the
  transcript is kept in the one history and counted under the user's assistant cap. Any other
  conversation, audience, key, a token past its end, a disabled user, or a missing secret: 401.
  A session's bearer has no dot, so the portal's call is read as before.
  `POST …/conversations/{id}/spoken-turns` is the same turn for the worker only, stopped when
  the worker gives it up (`2026-12-07-assistant-one-turn-at-a-time.md`).
- **The cap**: `CAPS.video_sessions`, `demo.video_sessions_per_day`, 3 by default (about 1 USD a
  full five-minute session at the video-assistant ADR's rates [V], so about 3 USD a day an
  account; nothing in `core` bounds the sum over accounts, against the video-assistant ADR's
  test budget of 10 USD a day), counted on
  the staff-only timeline row `assistant.video_session_opened` and carried across a reset as
  the other caps are. A session whose room could not be opened is not counted.
- **Order**: the cap is read, the room opened, then the cap read again, the conversation and the
  row written in one transaction under the chain's lock, so a burst cannot pass the cap; a
  refusal there, a write that throws, or LiveKit's answer lost after the room was made deletes
  the room, so that no worker waits in a room nobody will join. LiveKit is never called under the lock, which every write
  takes.

## Consequences

- The keys `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` on Vercel `core` (the video
  ADR's) open the feature; without them the route answers 503. `VIDEO_WORKER_SECRET`, on Vercel
  `core` and in LiveKit's agent secrets, opens the worker's turns (the owner sets both).
- A turn token is not revoked by signing out: it ends seven minutes after the opening at most.
- Someone who holds the LiveKit project holds both halves of the worker's credential (the
  token in the dispatch metadata, the secret in the agent secrets): the investor tools of a user
  who opened a session in the last seven minutes, read only.
- A burst still makes one room per concurrent request before the cap refuses all but the
  allowed ones; each refused room is deleted at once.
- Runway's participant still subscribes to the visitor's microphone: `core` cannot restrict it
  when it creates the room (a subscription permission is the publisher's), so the investor
  portal restricts it at the plugging step (#374).

## How it is held

- `apps/core/src/api/video-session.db.test.ts`: the answer and what LiveKit is asked, the
  metadata and its turn token, the staff-only rows, a conversation carried on and another
  user's refused, one ended while its room opened (the room deleted), other audiences, wrong
  fields, the cap and its parameter (no room past it), a burst, 503 counted for nothing.
- `apps/core/src/api/video-turn.db.test.ts`: the worker's turn on the video channel and its
  cap, refused without the worker's secret or with another, unset or short, for another
  conversation, key, audience, past its end, or a disabled user; the portal's call unchanged.
- `apps/core/src/video/livekit.test.ts`: the room's options, the dispatch, the visitor's grants
  decoded from the token, the configuration from the environment.
- `apps/core/src/domain/assistant/video.test.ts`: the turn token read back, refused with another
  key, a changed claim, a room not opened by `core`, or past its end.

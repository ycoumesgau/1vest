# Face ID proved by the phone's secret

Status: **accepted** (1 December 2026). On the mobile track's request #393, the owner chose
« Secret du téléphone » on a decision card: a random secret given at Face ID activation, kept
in the keychain behind Face ID, a single-use challenge bound to the order and the session's
device, and an HMAC answer checked by `core`. The routes, fields and names are a technical
contract, decided by the core session under the owner's standing rule of 30 November. This
decision adds to `2026-12-01-app-device.md` (and through it to the domain API) and
`2026-12-01-mobile-bridge.md`. Amended on 2 December 2026 for a redemption (#439: the owner's
answer, Face ID in the app for INV-26), decided as its technical contract by the same rule,
and on 6 December 2026 for its app side (#641).

## Context

Investor PRD 11.2, rule 2 [P]: « The signature is proved to the server, not asserted by the web
view. At activation the device receives a secret kept behind Face ID. A signature sends a proof
computed with it over the order. The server checks the proof and stores the device, the time
and the method. »

Until now, `checkConfirmation` took `method: 'face_id'` with the session's own `deviceId`
alone (#391). A web view that named the device could therefore sign without Face ID.

## Decision

- **The secret.** At Face ID activation, the shell draws 32 random bytes and keeps them in the
  iOS keychain behind biometrics (`expo-secure-store`, `requireAuthentication`). The key can
  only be read after a Face ID success on that phone.
  - The shell never calls `core` (bridge ADR). It hands the secret once to the page in its
    `device` message, and the portal's server relays it as `signingKey` on
    `POST /v1/investor/me/devices` or `PATCH …/me/devices/{id}`.
  - The key is 32 bytes in base64 or base64url, as `expo-crypto` and the platform give either.
  - The key must come with `biometrics: true` in the same body: otherwise 400
    `signingKey: needs_biometrics`, or `invalid` when it is not 32 bytes.
  - The key is accepted only from the phone's own app session, the session whose device it is:
    otherwise 400 `signingKey: not_this_device`. So a browser session, or another phone of the
    account, cannot enrol a secret of its own for that phone.
  - A new key from that session replaces the earlier one (a new activation).
  - `core` keeps the key sealed (AES-256-GCM, `seal`, from `AUTH_SECRET`) in
    `app.device.signing_key` (migration 0030).
  - The key is dropped when Face ID is turned off, on revocation, with the device's session
    (sign-in's `revokeSession`, `endDevicesOf`), and when a new registration takes the phone's
    push token.
  - The timeline holds only `signingKey: true | false`, never the key itself.
- **The challenge.** `POST /v1/investor/me/devices/{id}/challenges` takes
  `{ purpose: 'sign' | 'mandate', subscriptionId }`, `{ purpose: 'file', investorFileId }` or
  a redemption's (below), and answers 201 `{ challenge, message, expiresAt }`.
  - The route is under the device, not the order, because one route serves the four acts and
    the device is what the challenge binds first, before the act.
  - The device must be the caller's own live device and the calling session's (#391), with
    Face ID on and its key given. Otherwise the answer is 404, or 400
    `deviceId: face_id_off` when Face ID is on without a key (or with one sealed under a former
    `AUTH_SECRET`).
  - The order or file must be one the caller reads (`subscription.read`, `file.read`);
    otherwise the answer is 404.
  - A challenge is 32 random bytes, answered within two minutes, and used once.
  - `core` keeps only the challenge's keyed digest (purpose `challenge`), in
    `app.signing_challenge`, bound to the user, the device, the act and the order or file, or
    for a redemption the holder and its act's digest. It is deleted with its order, file or
    holder (a draft deleted).
  - A new challenge spends the device's earlier ones, so at most one waits per phone, as a new
    code spends the earlier codes.
  - Ten challenges a phone in an hour at most, then 429 `too_many_requests`, as the codes: each
    ask writes rows that stay.
  - Asking a challenge writes a staff-only timeline row, `device.face_id_challenge`, with the
    device, the act and the holder, as a code's sending does.
- **The proof.** After Face ID, the shell answers
  `proof = base64url(HMAC-SHA256(key, message))`.
  - `message` is `1vest:face-id:v1:<purpose>:<order or file id>:<challenge>`; for a
    redemption, the act's keyed digest in place of the id, since her own request has no row
    before it is confirmed. It is given as is by `core`, so the shell composes nothing, and the
    proof is computed over the order, or the redemption's act (PRD 11.2 rule 2).
  - The act carries `{ method: 'face_id', deviceId, challenge, proof }`: the signature,
    `sign_institutional`, the mandate (`payment-method`), the file's confirmation, and a
    redemption (`holders/{id}/redemption-requests`, `redemption-requests/{id}/confirm`).
- **The check** (`checkFaceId`, called by `checkConfirmation`) passes only when all of these
  hold:
  - the device as above;
  - the challenge of that device for that act and that order or file, unused and unexpired;
  - the proof, compared in constant time.
- **How a challenge is spent.**
  - A wrong proof spends the challenge, kept although the act is refused, as a wrong code
    counts an attempt.
  - A right proof leaves the challenge to the write, which uses it up in its own transaction
    (`consumeConfirmation`), as a code is. A write refused for another reason (a gate, the
    status) leaves the challenge to answer again. Two writes racing on one answer: one only.
  - The signature row keeps the device, the time and the method, as before.
- **`GET /me`** adds `deviceSigning`: true when the session's device has Face ID on and its key.
  It is what the web side reads to offer Face ID for an act.
- **What Face ID confirms**: `sign`, `mandate` and `file`, as the holder's signature
  (`checkConfirmation`'s act `signature`), never another act of those purposes; and
  `redemption` (#439), her confirmation of a redemption, the act the code by e-mail confirms.
- **A redemption's challenge**: `{ purpose: 'redemption', holderId, requestId }` for the request
  her adviser prepared, or `{ purpose: 'redemption', holderId, shareClassId, kind, … }` for her own,
  on the same route. The redemptions' service checks the act as for its code (her signatory
  right, the request waiting for her, the units she may ask), after the device, and gives its
  `redemptionAct`;
  the challenge keeps the holder (`holder_id`) and the act's keyed digest (`act_hash`,
  migration 0042). The message names the act; the proof confirms that act and no other: a
  challenge asked for 50 units does not confirm 60, nor one request another. The confirmed
  request's line says how (`confirmedWith`: `email_code`, or `face_id` with the platform).
  Foundations and INV-26 give a redemption « code ou Face ID »; the bank account's change and
  the firm's billing account keep the code by e-mail, as MOB-04 names only the signatures and
  the mandate (the file's confirmation is the same act of the holder).

A symmetric key keeps the shell to the keychain, with no native cryptographic module. Its costs
are named:
- `core` holds the secret, sealed.
- The secret crosses the page once, at activation, on its way through the portal's server. A
  compromised page in the phone's own app session could therefore enrol a secret of its own.
  Each enrolment is a staff-only timeline row (`device.updated`, `signingKey: true`).

The PRD's « the device receives a secret » is met by the activation: the phone draws the secret
and gives it to `core`, which is the option the owner chose.

## Consequences

- From this merge, a device without its key cannot sign with Face ID (`deviceSigning: false`).
- The web side and the shell are owed the rest:
  - the bridge's `device` message carries the secret once;
  - `biometric.request` carries the message, and `biometric.result` the proof;
  - `ACTS` gains the file;
  - the portal's server relays the registration and the challenge;
  - the web side offers Face ID on `deviceSigning`.

  This is issue #426, for the mobile track (#375), on the shared files it names. Until then,
  the portal signs with the code by e-mail.
- For a redemption (#439, INV-26's frames D1 v256, #641): `redemption` is an act of the
  grammar, its subject the act's keyed digest (43 base64url characters), never an id; the
  portal's relay asks the challenge for the request her adviser prepared or for her own by its
  figures, and leaves the act's check to `core`. A request's detail says how it was confirmed
  (`confirmedWith: { method, platform? }`, from its timeline line) to her and to 1vest, never
  to the firm. A shell built before this act drops the request: the page waits Face ID's two
  minutes, then the sheet says 1vest refused it and offers the code by e-mail.
- Rotating `AUTH_SECRET` makes every sealed key unreadable. Face ID then answers
  `face_id_off` until the phone activates again, as every session ends anyway.
- Two challenges asked at the same instant may both stay open until one is answered. Each
  still binds its phone and act.

## How it is held

- `apps/core/src/api/devices-routes.db.test.ts`:
  - the key's fields, and the key from the phone's own session only, never a browser;
  - the key sealed, absent from the timeline, and dropped when Face ID is off, on revocation,
    with the session (sign-out and INV-103) and with the push token taken;
  - the challenge's answer and its digest;
  - a wrong proof spending the challenge;
  - another act, another order (even with a proof over them), a newer challenge, past two
    minutes;
  - a right proof used up once;
  - a browser session, another user, another holder's order, wrong fields;
  - `deviceSigning`.
- `apps/core/src/domain/signing/signing.db.test.ts`:
  - a device named without a proof is refused, and the proof signs and is recorded;
  - a challenge left unused by a refused signature, then signing;
  - a challenge of phone A answered by phone B;
  - a key sealed under a former secret;
  - a draft deleted after a challenge.
- `apps/core/src/domain/files/confirmation.db.test.ts`: a file confirmed by Face ID, its
  challenge used with the submission, another holder's file, another file's challenge or an
  order's.
- The other Face ID cases (mandate, held order) prove through `kit.faceId`.
- `apps/core/src/domain/redemptions/redemptions.db.test.ts`: a redemption by Face ID, prepared or
  her own; another request's or other figures' challenge, a wrong proof, an adviser or another
  phone asking; a challenge used once, kept to its holder, none for a holder she does not sign
  for; `confirmedWith`. `api/devices-routes.db.test.ts`: the route's branch, and both acts'
  routes taking the proof.

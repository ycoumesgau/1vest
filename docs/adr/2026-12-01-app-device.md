# The app's device and the lowest app version

Status: **accepted** (1 December 2026) by the core session answering the mobile track's
requests #391 and #403 (`docs/external-workstreams.md`, section 2): the routes, fields and names
are a technical contract, the session's under the owner's standing rule of 30 November. It
amends the named anonymous list of `2026-11-25-auth-and-access.md` and adds to
`2026-11-26-domain-api.md`. The proof that the phone holds its device is
`2026-12-01-face-id-proof.md` (#393).

## Context

The mobile shell (`mobile/`, Expo) is a web view of the investor portal, with Face ID and push
(investor PRD 11.2, MOB-02, INV-103). `app.device` and `app.session.device_id` exist since lot 0;
no route filled them. The shell talks to the portal over its bridge, never to `core`.

## Decision

- **Routes**, investor audience only (404 elsewhere), each through `api/domain.ts`:
  - `POST /v1/investor/me/devices` `{ platform, label, pushToken, biometrics }`: registers the
    device and makes it the calling session's; 201 `{ id }`, or 200 with the session's live
    device, changed by the body (its platform excepted);
  - `PATCH /v1/investor/me/devices/{id}` `{ label?, pushToken?, biometrics? }`: one of the
    caller's live devices; `platform` is `read_only`, an empty body `nothing_to_change`;
  - `DELETE /v1/investor/me/devices/{id}`: revoked, its token dropped, Face ID off; 204.
  - `GET /v1/investor/me` adds `deviceId` and `deviceBiometrics`, the session's live device;
    the other audiences' answer has neither.
- **Only from the app.** Registering needs both the call's user agent, which the portal
  forwards on every call, and the one the session was opened with to carry `OnevestDemoApp/`
  followed by its version (`isAppAgent`, also INV-103's `kind: 'app'`, which read the bare
  marker before); 403 otherwise.
- **The iPhone and Android**: `platform` is `ios` or `android`, Android since the owner's choice
  of 1 December 2026 (#464; investor PRD 11 named the iPhone only).
- **Fields.** `label` is the model the system gives (« iPhone 15 »), 1 to 60 characters, never
  the phone's own name; `pushToken` is Expo's (`ExponentPushToken[…]`). The timeline rows
  (`device.registered`, `device.updated`, `device.revoked`) are staff-only and hold no token.
- **Face ID confirms on the calling session's own device only** (`checkConfirmation`): the
  `deviceId` must be `session.device_id` of the live session that signs, the signer's, with
  Face ID on. Not from a browser, nor from another phone of the account. The request asks for
  the session's device; before this lot no device existed, so nothing that worked is refused.
  The proof by the phone's secret is added by `2026-12-01-face-id-proof.md`.
- **The signed line says the phone** (#494): the `after` of `subscription.signed` (retail and
  institutional) and `subscription.mandate_signed` carries the confirmation's `method`
  (`email_code` or `face_id`) and, with Face ID, the signing device's `platform`, written with
  the line, so a page reopened on another device says how the act was signed. Every reader of
  the order's lines reads it (the holder, an LP team, the adviser's firm, staff): the kind of
  phone, nothing that names it.
- **A device ends with its session**: the shell's sign-out, INV-103's « Déconnecter », « Déconnecter
  les autres » and an e-mail change revoke the device of each session they end; « Déconnecter
  les autres » also ends the phones whose session went idle. Otherwise an idle session keeps its
  device, so that a push still reaches the phone: its session can no longer sign.
- **A session the app registered its device on keeps the app's days** (#441, investor PRD 9.1
  « on mobile the app lock replaces it »): it ends `auth.app_session_idle_days` (30 by default,
  a house parameter the administrator may lower, never raise) after its opening, whatever its
  activity, which bounds its idleness too, instead of the web's minutes and twelve hours; the
  shell's Face ID lock guards it meanwhile (the owner's choice, 1 December 2026). Revoking the
  session or its device (INV-103 « Retirer cet appareil », the shell's sign-out) ends it at
  once, so a session whose device was revoked no longer registers a new one. Registration
  answers `sessionExpiresAt`; the investor portal keeps its cookie until then. An app
  session's `expires_at` keeps the web's twelve hours and is not read for it. A web session
  keeps its minutes and hours. The app is known by its user agent, which a browser could
  imitate: in a demonstration, such a browser gains the days without the Face ID lock.
- **A push token belongs to one device.** Registering or changing a token takes it from any
  other device: the caller's own is revoked (the same phone, signed in again); another
  account's keeps its device without the token, with a staff-only row on its timeline (another
  account signed in on that phone: its notices must not show on a phone signed in as someone
  else).
- **The lowest app version** is the parameter `app.minimum_version` (`major.minor.patch`,
  checked when BO-94 changes it, seeded `0.1.0`; an invalid row reads `0.0.0`, every shell
  let in). `GET /v1/app-version` answers `{ minimumVersion }` to a portal's server only (its
  key, 404 otherwise, before the database). `packages/portal` reads it (`minimumAppVersion`)
  and compares it with the shell's version from its user agent (`shellVersion`, `isBelow`).

## Consequences

- The bridge's message that sends the shell to its update screen is the mobile track's (#375).
- A device whose session went idle stays live, and receives pushes, until it is revoked or its
  account signs out the others; it confirms nothing.
- A demo profile is one user for every visitor, so its devices are shared: which of them a
  push reaches is the push's rule (#392).
- `isAppAgent` keeps browsers out; it proves nothing, the user agent being the client's.

## How it is held

`apps/core/src/api/devices-routes.db.test.ts` (the routes, isolation, the end with the session,
the token's rule, Face ID from its session only), `account.db.test.ts` (the idle phones), `signIn.db.test.ts` (an app session's days),
`apps/core/src/api/routes.test.ts` (the anonymous list, the portal's key), the signed lines'
platform in `signing.db.test.ts`, `institutional.db.test.ts` and `debit.db.test.ts` (#494),
`parameters.db.test.ts` and `app-version.test.ts` (the version's check), and
`packages/portal/src/app-version.test.ts`.

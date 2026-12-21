# The mobile shell and its bridge

Status: accepted (2026-12-01) for the shape of the bridge, its grammar, the shell's checks and how
the native texts are read: technical choices of the mobile workstream (#375,
`docs/external-workstreams.md`). The proof of a Face ID signature (investor PRD 11.2, rule 2)
was the owner's (authentication): chosen on 2026-12-01 (#375) and decided by `core` in
`2026-12-01-face-id-proof.md`; this file says how the shell and the portal carry it. MOB-06's
anonymous link follows the PRD (owner's answer on #375, 2026-12-01; built by `core`, #443).

## Context

The app is the investor portal at phone width in a web view, plus what only the phone can do
(investor PRD 11; foundations 11.3: every screen stays web). Expo is decided (#375), in
`mobile/`, outside the pnpm workspace, with its own lockfile (repository shape ADR). The PRD asks
for « one bridge, a short list of messages »: lock state; a scan and its image; a biometric
confirmation and its result; the device's registration for push; a link; a haptic. The portal
knows it runs in the shell by its user agent (`OnevestDemoApp/<version>`, #310), which `core`
already reads (`APP_MARKER`).

## Decision

- **The shell never holds the session and never calls `core`.** The portal does, from its server,
  as for every call (rule 5). The shell tells the page what it knows (the device, Face ID, the
  push token, a scan); the page's web side relays it to its portal's server, which calls `core`
  with the caller's session (#391 for the device, #392 for push).
- **One grammar, in one file**: `packages/portal/src/native/grammar.ts`, with its tests. Each
  message carries the tag `iv-bridge-1` and a `type` from a closed list; each field is checked
  (identifiers, an `https` address without credentials, Expo's token shape, at most four JPEG
  pages under a size cap); a page's message is at most 10,000 characters. `readWebMessage` and `readShellMessage` return
  null for anything else, which is dropped. Portal to shell: `session`,
  `scan.request`, `biometric.request`, `push.ask`, `device.ask`, `settings`, `link.open`,
  `haptic`, `settings.open`. Shell to portal: `device`, `scan.result`,
  `scan.cancelled`, `biometric.result`, `app.active`.
- **The shell reads a copy** of that file, written by `mobile/scripts/sync.mjs`
  (`src/generated/grammar.ts`), which `npm run check` compares with its source: the two sides
  cannot drift.
- **Origin checked.** The shell reads a message only when the page that posted it is on the
  portal's origin (`https://investor.1vest.app`, a build parameter), never by host
  name alone. It answers with an event `iv-shell` on the page's `window`, the message as a JSON
  string, never as code. The web view loads only the portal's origin: a document's signed
  address (`/storage/v1/object/sign/`) goes to the phone's share sheet, any other `https`
  address to the phone's browser, anything else (`http`, `javascript:`, `data:`, `file:`) is
  refused (`mobile/src/links.ts`). A frame inside the page loads the portal or the fund's video
  player (`player.vimeo.com`) and nothing else (on Android, whose web view does not tell a frame's
  navigation, the page's `frame-src` holds its own frames, #481); a navigation inside a frame never opens the
  browser (a new window it asks for goes through the same rules as a link of the page). A link to the app
  (a universal link of the investor portal, `https://investor.1vest.app/…`, chosen
  by the owner on 2026-12-01 so that one link works with or without the app, its file served by
  the portal (#442); the scheme `onevest://open?path=…`; a push's `data.path`) names a path
  of the portal only, opened after the lock and after the first page has loaded. While the lock, a question, a
  scan or offline covers the page, the shell reads no message of it but the probe
  (`2026-12-14-mobile-blank-page.md`).
- **Face ID** is `expo-local-authentication`, without the passcode fallback: a cancel is not a
  failure; three failures, or the system's lockout, lead to the portal's sign-in by e-mail
  code (MOB-01). The lock is a pure machine (`mobile/src/lock.ts`): at launch and after five
  minutes in the background (`LOCK.afterMs`), only for a signed-in space with Face ID chosen.
  The app switcher shows the logo alone. The lock is released only when the top frame reaches
  the portal's sign-in page (`/connexion`), never on a message of the page (the page can say it is signed in, never that it is not); the
  count of failures, and « Se connecter avec un code », are kept on the phone until then, so a
  relaunch gives no new tries, and unreadable choices fail closed. Face ID is turned off
  (INV-103) only after a Face ID, or when the phone no longer has it. A signature (MOB-04) shows the portal's own sheet, then the phone's Face ID prompt
  (owner, 2026-12-01: the server holds the amount and the fund). A signature with Face ID is proved by the phone's
  secret (`2026-12-01-face-id-proof.md`, #426): when Face ID is turned on, and again on a new
  session (`core` drops the secret with its session), the shell draws 32 random bytes
  (`expo-crypto`), keeps them in the keychain behind Face ID (`expo-secure-store`,
  `requireAuthentication`, this device only; the former deleted first: an update would ask
  Face ID) and gives them once in `device.signingKey`. Drawn again at each new
  session (owner, 2026-12-01, #460): the secret crosses the page once per session (#426). For an
  act, the page asks its server for `core`'s challenge and posts its text in
  `biometric.request`; reading the secret is the Face ID prompt, and the shell answers the
  HMAC-SHA256 of that text (`biometric.result.proof`). The shell composes nothing and keeps no
  order: the grammar accepts only a challenge's text as `core` writes it; the page waits two
  minutes at most, a challenge's life. Turning Face ID off drops the secret. The
  shell vibrates on a Face ID failure; the page posts the signature's haptic once `core` has
  signed, and the error's on `core`'s refusal (PRD 11.2, rule 6).
- **The device is relayed by `ShellSignedIn`.** On each signed-in page it listens, says
  « signed in », then asks `device.ask`; each `device` answer goes to the investor portal's
  server action (`relayDevice`), which reads it again with the grammar and sends `core`
  `POST /me/devices` (`core` registers the phone as the session's, or changes it). A state this
  session already relayed (an `httpOnly` cookie holding a hash of the session and the state) is
  not sent again; a new session on the same phone is, so that its device and push token are its
  own; a secret always is. The
  portal shows « Signer avec Face ID » only inside the shell and only when `/me` says
  `deviceSigning`; otherwise the code by e-mail, as on the web.
- **The scan** is the phone's own scanner (VisionKit) through
  `react-native-document-scanner-plugin` 2.0.4 (a turbo module with an Expo config plugin), one
  page per call so that each page can be retaken (MOB-03); JPEG at quality 70.
- **Native texts** are keys of `packages/i18n` (`ui.applock.*`, the kit's, and `mob.*`, new),
  read through the generated copy `src/generated/texts.ts`; the texts the phone's system shows
  (the app's name, Face ID, the camera) through `src/generated/system.json` and Expo's `locales`
  (`src/generated/locales/{fr,en}.json`). French unless the phone is in English. The CMS's
  replacements of a text reach the portal, not the shell: a native text changes with a build. The kit's light colours (and dark `bg`) and sizes are copied the same way
  (`src/generated/tokens.ts`); the kit's fonts converted once to TTF, its icons and logo rendered to PNG by `mobile/scripts/render-assets.cjs`.
- **The shell's checks**: `npm run check` in `mobile/` (the copies up to date, TypeScript, Vitest
  on the pure modules). The repository's Biome and secretlint already cover `mobile/`;
  `scripts/outside-checks.mjs` runs the shell's check in `verify.mjs` and CI (#402, merged).
- **Install** with `npm ci`; add a dependency with npm 11.6.2
  (`docs/pitfalls/2026-12-01-npm-10-install-edgesout.md`), pinned exact.
- **Android.** The owner chose on 2026-12-01 Google Play internal testing, « empreinte ou
  visage » for Face ID (`mob.android.*`, `onPlatform`), strong biometrics only for the lock and the
  signature, and push through Firebase (`GOOGLE_SERVICES_JSON`, EAS). Ours: one
  identifier on both stores; App Links; the back button (`src/back.ts`), never past the lock;
  `device.platform`, the page reading it from the user agent; the app switcher's snapshot refused
  (`plugins/hide-recents.js`); scripts injected only into the portal's origin; the portal's
  texts by `useShellPlatform()` or the request's user agent (#474). Plans: `2026-12-01-android*.md`.
  Edges (#482, #483, D0 v107-v112): edge to edge, `data-os` by user agent; the shell sets
  `--iv-safe-bottom`, `data-keyboard`, `data-nav`: styles, not messages. Android's 3 buttons
  (inset >= 40 dp; owner, 2026-12-02): a band in the page's theme (`session.theme`), the web
  view above it (plans 4e, 4f).
- **Downloads.** A document's signed address goes to the share sheet, the file deleted from the
  phone once shared. A file the portal serves behind its session cookie (a bulletin, bank
  details, an export) is not shared yet: the shell's download carries no cookie; step 2 settles it
  by a signed address or by the page handing the file over.

## Reasons

- The session stays where it is (an `HttpOnly` cookie of the portal); a shell that held a token
  would be a second client of `core` to secure, and the PRD asks for none.
- A closed list checked on both sides is what the PRD asks; the copy with its check keeps one
  source without making the shell a member of the workspace (Expo pins its own React).
- One page per scan call: VisionKit's own multi-page mode returns all pages at once, and
  MOB-03 draws a retake per page.
- Android: Android takes the switcher's snapshot before React can draw a cover, so the activity
  refuses it (API 33+) or keeps its window secure while paused (below 33, screenshots in use
  stay allowed); a slow decision (250 ms) lets a load through, so a script checks its origin.

## How it is held

- `packages/portal/src/native/grammar.test.ts`: every message read, every bad field dropped; `mount.dom.test.tsx`, the relay of the device;
  `face-id-server.test.ts` (what reaches `core`, once per session, a challenge kept only for its
  act and order); `apps/investor/src/components/signature-face-id.dom.test.tsx` and
  `souscrire/[id]/face-id.test.ts` (INV-54 with Face ID); Android's texts: `packages/ui/src/biometric.test.tsx`,
  investor `lib/biometric.test.ts`, `app/android-wording.test.ts`; the frames and the edges:
  investor `frames.test.ts`, `packages/ui/src/tabbar-sticky.test.ts`; both stores' links:
  investor `.well-known/*/route.test.ts`.
- `mobile/src/hmac.test.ts`: the proof against RFC 4231's vectors and the formula of `core`'s
  ADR; `mobile/src/native/signing.test.ts` (the keychain's options, cancel and failure, 32
  bytes); `mobile/src/secret.test.ts` (when the secret is given and drawn);
  `mobile/src/face-id-flow.test.ts` (turning Face ID on and off, a new session, the answer to
  `biometric.request`, its haptic).
- `mobile/src/bridge.test.ts` (origin, escaping, nothing read while covered),
  `links.test.ts` (where an address goes, what a frame loads, the path a link names,
  the sign-in page), `lock.test.ts` (the lock's rules),
  `texts.test.ts` (both languages; no Face ID on Android), `back.test.ts`, `platform.test.ts` and `page-edges.test.ts` there,
  `hide-recents.test.ts`, `app-config.test.ts` (both stores' identity and links),
  `native/biometrics.test.ts`, `revive.test.ts` and `node scripts/sync.mjs --check`: run by
  `npm run check` in `mobile/`, which the fast level and CI run (#402).
- On a phone: the done-when of #375, reported on the issue.

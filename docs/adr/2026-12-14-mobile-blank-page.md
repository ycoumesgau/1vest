# The app's blank page drawn again

Status: **accepted** (14 December 2026). A technical rule of the shell, decided by the session;
it amends `2026-12-01-mobile-bridge.md`, whose rules on links and messages it keeps.

## Context

The app came back to the front on a white page and
stayed there until it was killed; no crash was reported (TestFlight, Expo). The system ends a web
view's page process to reclaim memory, mostly while the app waits in the background.
`react-native-webview` implements WebKit's `webViewWebContentProcessDidTerminate` and only logs
it, so WebKit no longer reloads the page by itself; on Android, `onRenderProcessGone` keeps the
app alive but the view is dead. The shell answered neither.

## Decision

- **The page must show itself drawn** (`mobile/src/revive.ts`, a pure machine): a probe, injected
  every second, finds text in its body (every page of the portal carries the « Démonstration »
  banner) and answers from the portal's origin, within 20 s of a web view's mount, or 5 s of the
  app's return to the front (a tick more than 3 s after the last one is such a return, whichever
  comes first). The web view's load events are not used: on Android a client-side navigation
  sends a load start and no load end, on iOS a load end.
- **A failure** is a window that ends without a drawn page, the page's process ended (iOS
  `onContentProcessDidTerminate`, Android `onRenderProcessGone`), or a failed load of the top
  frame on a connected phone (`onError`, or a 5xx: both platforms send `onHttpError` for the main
  frame only); each for the view on screen only. A drawn page
  is no success while a server error holds since its view was mounted.
- **Each failure mounts a new web view at the page's last address** (the portal for `/auth/…`),
  after 1, 3, 8, then 15 s; at once when the process ended. After the third failed reload,
  MOB-05 bis shows (D1 (suite) v49 `MEspaceNeRepondPas`, « Votre espace ne répond pas »), the
  fourth reload as a try (« Nouvel essai… »); after it, only « Réessayer » reloads. A drawn page
  drops a planned reload and takes the screen away; a failure 30 s or more after it showed drawn
  starts the count again, so a page whose process ends soon after each draw is not reloaded
  forever. Offline, nothing is
  judged: MOB-05 wins, and the connection back, like its « Réessayer », mounts a new view at the
  last address.
- **The launch screen covers each new view until its page shows itself drawn** (D1 v239
  `MAppLancement`; a server's error page is no page): the system's launch image, at the same size
  and place, then « Démonstration »; the white of a page not yet drawn is never seen, at launch
  nor after a reload. Its wait (D1 (suite) v53 `MAppLancementAttente`, `mobile/src/launch.ts`):
  the kit's bar at 2 s on the web view's progress, from 20 %, capped at 90 %, never back, a sheen
  when it stalls 1.5 s, « Le chargement est plus long que d'habitude. » at 10 s. A page silent
  under it is reloaded at once at 20 s, under the same screen; silent again, MOB-05 bis takes over
  with a fade (the frame's state 5, which wins over the three reloads of v49 for this case). It
  gives way to MOB-05 offline at once. Once drawn, the screen reader goes to the page's first
  heading. A new view is told to the machine by its key, never by the web view's handle, which
  a render renews (`docs/pitfalls/2026-12-14-ref-callback-renews-the-handle.md`).
- **The probe's answer is no act**: read even under the lock, from the portal's origin only; it
  can only settle or end a window.

## Consequences

The page's state that lived only in the dead view (a form not yet saved) is lost, as it was;
what the portal saves on the server comes back with the page. The machine is tested with both
platforms' event orders; `App.tsx` only feeds it events and runs its effects: a render test
(`mobile/src/app.render.test.ts`, the native parts replaced) checks that a launch lifts and that a
replaced view is covered again, and a device checks the rest.

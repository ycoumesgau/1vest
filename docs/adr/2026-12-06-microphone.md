# The microphone in the mobile app

Status: accepted (2026-12-06), a technical choice of the mobile workstream (#375, #714,
`docs/external-workstreams.md`). The screens are D1 v267-v268's (#712) and v270's bubble (#722);
the dictation in the app is D0 v116's (#734: the kit's `micRefusal`, built by the portal in
`dictation/refusal.ts`, the same one-shot and the same microphone asked on return).

## Context

The investor portal's video call (#395) and its dictation ask the microphone. In the app the web
view must be allowed it by the phone, and D1 v267 draws, for a refusal in the app, « Ouvrir les
réglages », the app's page in the phone's settings, the state read again on return.

## Decision

- **Declared on both phones**: iOS `NSMicrophoneUsageDescription` (catalogue key
  `mob.system.microphone_usage`, through `sync.mjs`); Android `RECORD_AUDIO`, and
  `MODIFY_AUDIO_SETTINGS`, which WebRTC's audio routing needs.
- **Who may take it.** On iOS the web view grants it to the portal's own host without a prompt of
  its own and refuses any other origin (`mediaCapturePermissionGrantType`
  `grantIfSameHostElseDeny`, `MEDIA` in `mobile/src/front.ts`); it compares with the top page's
  host, which the shell's routing keeps on the portal. On Android, react-native-webview asks the
  runtime permission for any request, with no origin rule: the portal sends
  `Permissions-Policy: microphone=(self)`, so no frame may ask, and `frame-src` holds which
  frames load.
- **The bridge**: `settings.open` (page to shell, no field) opens `Linking.openSettings()`;
  `app.active` (shell to page) is said once after each time away, when the page is uncovered
  (`uncovered` in `front.ts`: the space open past the lock, no question, scan, offline page or
  switcher cover), never behind Face ID.
- **The refusal in the app** is `mic-app`: in the app the web view never prompts, so a
  `NotAllowedError` is the phone's. It is told by the bridge's own test, from the first shell that
  declares the microphone (`inMicrophoneShell`: the marker at 0.2.0 or later, and the bridge; an
  older build keeps the browser's states, its settings having no switch), not by the Permissions
  API, which in WKWebView may say « prompt » for a
  microphone the phone refuses.
- **Asked again only after « Ouvrir les réglages »**: a one-shot flag, set when the page posted
  the message (the shell may still drop it while covered), spent by the next `app.active`
  within ten minutes (`SETTINGS_RETURN_MS`). Another return to the front asks nothing: on
  Android a system prompt pauses the app, and asking again unasked would spend the person's last
  chance to be asked (Android 11+). The microphone is asked, not the permission read: the phone's
  answer is the only reliable one (v267: « Au retour, l'état du micro est relu »). Allowed, the
  call goes on: the room follows the person's own clicks, « Appel vidéo » then « Ouvrir les
  réglages » (the video track's rule: no room before the person's click); nothing opens one on a
  return the person did not start. Allowed by hand in Settings, without the button, nothing is
  read on return: the button, pressed then, comes straight back and the call goes on.
- **The chat's dictation** names the phone's settings in the app (`ui.chat.mic.phone`, D0's
  ChatPanel).

## Not measured

On a phone: the grant rules, Android asking again after a refusal that is not permanent, and
whether iOS ends the app when its microphone is allowed in Settings (then the page reloads behind
the lock, the call's state lost). The owner's device check, on the next builds.

## How it is held

- `mobile/src/front.test.ts` (`away`, `sayBackInFront`, `uncovered`, `MEDIA`),
  `mobile/src/app-config.test.ts` (the declarations and both locales).
- `packages/portal/src/native/grammar.test.ts`, `use-shell.test.ts`,
  `back-in-front.dom.test.tsx` (the two messages); `assistant/video/in-app.dom.test.tsx` (the
  state, the page and the bubble, the one-shot, the browser left as it was);
  `assistant/dictation.dom.test.tsx`; investor `frames.test.ts` (the policy);
  `dictation/refusal.dom.test.tsx` and `dictation/provider.test.tsx` (the dictation's one-shot,
  the microphone asked, the prop), `packages/ui/src/dictate-app.dom.test.tsx` (D0 v116's states).
- Not held by a test: `App.tsx`'s wiring (the flag, the send, `Linking.openSettings`).

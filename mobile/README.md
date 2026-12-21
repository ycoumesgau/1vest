# Mobile shell

The investor portal at phone width in a web view, with the phone's edges: the Face ID lock
(MOB-01), the activation questions (MOB-02), the document scan (MOB-03), Face ID on a signature
(MOB-04, its sheet drawn by the portal), offline (MOB-05), notifications, the share sheet and
haptics. Investor PRD, section 11; issue #375; decisions in `docs/adr/2026-12-01-mobile-bridge.md`.

Outside the pnpm workspace, with its own lockfile. Expo SDK 58, iPhone only, TestFlight internal
testing only.

## Commands (from `mobile/`)

| Command | Purpose |
| --- | --- |
| `npm ci` | Install from the lockfile |
| `npm run check` | The copies up to date, TypeScript, the tests of the pure modules |
| `npm run sync` | Write the copies of the grammar, the texts and the tokens (needs the root `pnpm install`) |
| `npx expo export --platform ios` | Bundle the JavaScript, as a build would |
| `node scripts/render-assets.cjs` (from the root) | Render the logo, the icons and the placeholders from the kit |

A build runs on Expo's servers (`eas build --platform ios --profile production`), with the
owner's Expo organisation and Apple team; never in a loop (the free quota counts builds).

## Files

- `App.tsx`: the web view and the native screens over it.
- `src/bridge.ts`, `src/links.ts`, `src/lock.ts`: the pure rules, tested.
- `src/native/`: the phone's modules (Face ID, scanner, notifications, share sheet, haptics, the
  shell's choices).
- `src/screens/`: the native screens, in the kit's tokens.
- `src/generated/`: copies written by `scripts/sync.mjs`, never edited by hand.

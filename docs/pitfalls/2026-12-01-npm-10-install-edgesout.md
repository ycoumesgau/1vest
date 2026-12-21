# `npm install` of npm 10.9 fails in `mobile/`

Measured: 2026-12-01.

## Symptom

In `mobile/` (Expo SDK 58, its own `package-lock.json`), adding a dependency with the bundled
npm 10.9 stopped inside npm: `Cannot read properties of null (reading 'edgesOut')`.

## Cause

npm 10.9's tree builder, on Vitest 5's optional peer dependencies. `npm ci` of the same lockfile
with the same npm passes: only the resolution of a new tree fails. npm 11.6.2 resolves it.

## Remedy

Add a dependency with `npx -y npm@11.6.2 install <name>@<version>`, then check the exact pin in
`package.json` (`.npmrc` has `save-exact`). Install with `npm ci`, which npm 10 reads.

## Measured again: 2026-12-02

Adding `expo-navigation-bar` with npm 11.6.2 also pruned two optional `@emnapi` entries from the
lockfile; npm 10.9.9's `npm ci` then refused it (`Missing: @emnapi/core@2.0.0-beta.2 from lock
file`). Remedy: keep the lockfile as it was and add only the new package's entries (the root's
dependency and its `node_modules/<name>` block, taken from npm 11's result), then run `npm ci` with
npm 10 on a copy before pushing.
